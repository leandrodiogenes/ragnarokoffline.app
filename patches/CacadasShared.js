/**
 * UI/Components/CacadasWindow/CacadasShared.js — o que a janela de Caçadas e o
 * Painel Admin usam em comum: o formato do registro de caçada (ler e escrever),
 * nomes de monstro/mapa, arte (minimapa, ícone, ilustração do item) e tabelas.
 *
 * Registro (espelho de npc/cacadas.txt), campos separados por "/":
 *   tipo/mapa/nvmin/nvmax/classes/flags/objetivos/recompensas
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import BasicInfo from 'UI/Components/BasicInfo/BasicInfo.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import { itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';

export const fmt = n => Number(n || 0).toLocaleString('pt-BR');

export function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

// Nomes que o servidor manda (MVPs novos que a tabela do client não tem).
export const serverMobNames = new Map();
/** O servidor disse o nome: vale para quem a tabela do client não tem. */
export function nomeDoServidor(id, nome) { if (nome) serverMobNames.set(+id, nome); }
export function mobName(id) { return MonsterNameTable[id] || serverMobNames.get(+id) || `Monstro #${id}`; }

/**
 * EXP que falta para o próximo nível (base ou classe) — #396.
 * O readparam(NextBaseExp) do rAthena corta o valor para 32 bits: do nível ~250
 * em diante ele passa de 2,1 bi e chega negativo ou errado. O client recebe o
 * mesmo número inteiro no pacote 0xacb (64 bits) e o guarda no BasicInfo: ele
 * vale primeiro; o do servidor só se o client ainda não tiver o dele.
 */
export function nextLevelExp(serverValue, job) {
	const own = Number(job ? BasicInfo.job_exp_next : BasicInfo.base_exp_next);
	if (own > 1) return own;
	const v = Number(serverValue);
	return v > 0 ? v : 0;
}

export function mapName(map) {
	const name = DB.getMapName(`${map}.rsw`, '');
	return name ? `${name} (${map})` : map;
}

/** Texto do servidor -> caçada. `rec@prog` traz o progresso (caçadas ativas). */
export function parseHunt(text) {
	if (!text || text === '-') return null;
	const [rec, prog = ''] = text.split('@');
	const f = rec.split('/');
	const type = Number(f[0]) || 1;
	const pg = prog ? prog.split(',').map(Number) : [];
	let objectives;
	if (type === 2) {
		objectives = [{ map: true, goal: Number(f[6]) || 0, done: pg[0] || 0 }];
	} else {
		objectives = (f[6] || '').split(',').filter(Boolean).map((token, i) => {
			const [id, goal, level] = token.split(':').map(Number);
			return { id, goal, level: level || 0, done: pg[i] || 0 };
		});
	}
	const rewards = { base: 0, job: 0, zeny: 0, items: [], buffs: [] };
	for (const token of (f[7] || '').split(',').filter(Boolean)) {
		const kind = token[0], value = token.slice(1);
		if (kind === 'b') rewards.base += Number(value) || 0;
		else if (kind === 'j') rewards.job += Number(value) || 0;
		else if (kind === 'z') rewards.zeny += Number(value) || 0;
		else if (kind === 'i') {
			const [id, qty] = value.split('x').map(Number);
			if (id > 0) rewards.items.push({ id, qty: qty || 1 });
		} else if (kind === 's') {
			const [sc, sec, val, ...label] = value.split(':');
			rewards.buffs.push({ sc: +sc, sec: +sec || 0, val: +val || 0, label: label.join(':') || `Efeito #${sc}` });
		}
	}
	const hunt = {
		type, map: f[1] || '', minLv: Number(f[2]) || 0, maxLv: Number(f[3]) || 0,
		classes: f[4] || '', flags: f[5] || '', objectives, rewards
	};
	hunt.complete = objectives.length > 0 && objectives.every(o => o.done >= o.goal);
	hunt.noDeath = hunt.flags.includes('d');
	hunt.autoReward = hunt.flags.includes('a');  // catálogo: recompensa pelas regras no sorteio
	hunt.autoCount = hunt.flags.includes('q');   // catálogo: quantidade de abates pelas regras
	hunt.fromCatalog = hunt.flags.includes('c'); // no quadro: veio do catálogo
	hunt.weekly = hunt.flags.includes('w');      // catálogo: caçada semanal
	// campo 9 (o servidor acrescenta na janela): "mín-máx:nível do chefe"
	const [lvr = '', blv = ''] = String(f[9] || '').split(':');
	const [lvLo, lvHi] = lvr.split('-').map(Number);
	hunt.lvLo = lvLo || 0;
	hunt.lvHi = lvHi || 0;
	hunt.bossLv = Number(blv) || 0;
	hunt.raw = rec;  // para saber se a caçada da mesma posição mudou
	// chefe final (campo 8): "c" = campeão do monstro; "m<mob>:<fragmentos>" = MVP;
	// "m<mob>:<frag>+<mob>:<frag>" = vários MVPs juntos (semanal). mob/frags = o 1º.
	const boss = f[8] || '';
	hunt.boss = boss === 'c' ? { kind: 'c' }
		: boss[0] === 'm' ? (() => {
			const mobs = boss.slice(1).split('+').map(t => { const [mob, fr] = t.split(':').map(Number); return { mob: mob || 0, frags: fr || 1 }; }).filter(b => b.mob);
			return { kind: 'm', mob: mobs[0]?.mob || 0, frags: mobs[0]?.frags || 1, mobs };
		})()
		: null;
	return hunt;
}

// Caracteres que o registro usa como separador (e o chat/protocolo também).
const UNSAFE = /[\/,:~|@#\s]+/g;
const cleanLabel = text => String(text || '').replace(/[\/,~|@#]/g, ' ').replace(/\s+/g, ' ').trim();

/** Caçada -> texto do registro (o inverso de parseHunt, sem progresso). */
export function serializeHunt(h) {
	const map = String(h.map || '').replace(UNSAFE, '');
	const objs = h.type === 2
		? String(Math.max(1, h.objectives[0]?.goal | 0))
		: h.objectives.map(o => `${o.id | 0}:${Math.max(1, o.goal | 0)}:${o.level | 0}`).join(',');
	const r = h.rewards, rw = [];
	// Math.floor, nunca "| 0": a EXP de nível alto passa de 32 bits e viraria negativa (#1389).
	if (r.base >= 1) rw.push(`b${Math.floor(r.base)}`);
	if (r.job >= 1) rw.push(`j${Math.floor(r.job)}`);
	if (r.zeny >= 1) rw.push(`z${Math.floor(r.zeny)}`);
	for (const it of r.items) rw.push(`i${it.id | 0}x${Math.max(1, it.qty | 0)}`);
	for (const b of r.buffs) rw.push(`s${b.sc | 0}:${Math.max(1, b.sec | 0)}:${b.val | 0}:${cleanLabel(b.label)}`);
	const classes = String(h.classes || '').replace(/[^f0-9,]/g, '');
	const flags = (h.noDeath ? 'd' : '') + (h.autoReward ? 'a' : '') + (h.autoCount ? 'q' : '') + (h.weekly ? 'w' : '');
	const boss = !h.boss ? '' : h.boss.kind === 'm' ? `m${bossList(h).map(b => `${b.mob | 0}:${Math.max(1, b.frags | 0)}`).join('+')}` : 'c';
	const parts = [h.type === 2 ? 2 : 1, map, h.minLv | 0, h.maxLv | 0, classes, flags, objs, rw.join(',') || 'z0'];
	if (boss) parts.push(boss);
	return parts.join('/');
}

/** MVPs do chefe: [{mob, frags}] (o 1º vem de boss.mob/frags, que o painel edita). */
export function bossList(h) {
	if (h?.boss?.kind !== 'm') return [];
	const rest = (h.boss.mobs || []).slice(1).filter(b => b.mob && b.mob !== h.boss.mob);
	return [{ mob: h.boss.mob | 0, frags: Math.max(1, h.boss.frags | 0) }, ...rest].filter(b => b.mob);
}

export function huntTitle(h) {
	if (h.type === 2) return `Abater ${h.objectives[0].goal} monstros em ${mapName(h.map)}`;
	if (h.objectives.length === 1) return `Caçar ${h.objectives[0].goal}× ${mobName(h.objectives[0].id)}`;
	if (!h.objectives.length) return 'Caçada sem objetivos';
	return `Caçada mista: ${h.objectives.map(o => mobName(o.id)).join(', ')}`;
}

// ---------------------------------------------------------------------------
// Arte. O Client.loadFile responde NA HORA quando o arquivo está em cache —
// antes de o elemento entrar na tela —, então nada pode depender de
// `isConnected` no callback: tudo passa por Promise (sempre assíncrona).
// Falha pode ser passageira (mapa carregando): não guarda o "sem imagem".
// ---------------------------------------------------------------------------
function cachedLoad(cache, key, path) {
	if (!cache.has(key)) {
		const load = new Promise(resolve => {
			try { Client.loadFile(path, url => resolve(url || null), () => resolve(null)); }
			catch (e) { resolve(null); }
		});
		cache.set(key, load);
		load.then(url => { if (!url) cache.delete(key); });
	}
	return cache.get(key);
}
const mapArt = new Map();
const itemArtCache = new Map();

export function mapImage(map) { return cachedLoad(mapArt, map, `${DB.INTERFACE_PATH}map/${map}.bmp`); }

/** Miniatura do mapa; a que vem vazia no jogo (quase toda instância) vira a planta do terreno, no mesmo quadrado. url, ou null. */
const mapPictures = new Map();
export function mapPicture(map) {
	if (!mapPictures.has(map)) {
		const made = makePicture(map).catch(() => null);
		mapPictures.set(map, made);
		made.then(url => { if (!url) mapPictures.delete(map); });
	}
	return mapPictures.get(map);
}
async function makePicture(map) {
	const url = await mapImage(map);
	if (url) {   // tem desenho? conta os pontos claros numa cópia pequena
		const img = new Image(), c = document.createElement('canvas');
		img.src = url;
		await img.decode().catch(() => {});
		c.width = c.height = 64;
		const g = c.getContext('2d');
		if (img.width) g.drawImage(img, 0, 0, 64, 64);
		const px = g.getImageData(0, 0, 64, 64).data;
		let light = 0;
		for (let i = 0; i < px.length; i += 4) if (px[i + 3] && px[i] + px[i + 1] + px[i + 2] > 45) ++light;
		if (light > 40) return url;
	}
	const gat = await new Promise(done => Client.loadFile(`data/${DB.mapalias[`${map}.gat`] || `${map}.gat`}`, done, () => done(null)));
	if (!gat) return null;
	const { width: w, height: h, cells } = gat, side = Math.max(w, h), k = Math.max(1, Math.floor(1600 / side)), plan = document.createElement('canvas'), out = document.createElement('canvas');
	const free = (x, y) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && (cells[(y * w + x) * 5 + 4] & 2);   // a beirada do mapa é um anel livre onde ninguém chega
	plan.width = w; plan.height = h;
	const p = plan.getContext('2d'), data = p.createImageData(w, h);
	for (let y = 0; y < h; ++y) for (let x = 0; x < w; ++x) {
		if (!free(x, y)) continue;
		const wall = !free(x - 1, y) || !free(x + 1, y) || !free(x, y - 1) || !free(x, y + 1);
		data.data.set(wall ? [170, 186, 146, 255] : [104, 122, 84, 255], ((h - 1 - y) * w + x) * 4);   // tema: imagem (planta do mapa)
	}
	p.putImageData(data, 0, 0);
	out.width = out.height = side * k;
	const o = out.getContext('2d');
	o.imageSmoothingEnabled = false;
	o.drawImage(plan, (side - w) / 2 * k, (side - h) / 2 * k, w * k, h * k);
	return new Promise(done => out.toBlob(blob => done(blob ? URL.createObjectURL(blob) : null)));
}

/** A ilustração grande do item (a do Cash Shop), ou null. */
export function itemArt(id) {
	const info = DB.getItemInfo(id);
	if (!info?.identifiedResourceName) return Promise.resolve(null);
	return cachedLoad(itemArtCache, id, `${DB.INTERFACE_PATH}collection/${info.identifiedResourceName}.bmp`);
}

/** A ilustração da carta (cardbmp, a do clique direito), ou a do Cash Shop, ou null. */
const cardArtCache = new Map();
export function cardArt(id) {
	const info = DB.getItemInfo(id);
	if (info?.illustResourcesName) {
		return cachedLoad(cardArtCache, id, `${DB.INTERFACE_PATH}cardbmp/${info.illustResourcesName}.bmp`)
			.then(url => url || itemArt(id));
	}
	return itemArt(id);
}

// Minimapas carregam só quando entram na tela: são BMPs grandes decodificados no
// thread principal, e uma lista com centenas deles travava a página (e estourava
// o tempo de resposta dos pedidos ao servidor).
const lazyMaps = new WeakMap();  // box -> função que carrega
const mapObserver = typeof IntersectionObserver === 'function'
	? new IntersectionObserver(entries => {
		for (const e of entries) {
			if (!e.isIntersecting) continue;
			mapObserver.unobserve(e.target);
			lazyMaps.get(e.target)?.();
			lazyMaps.delete(e.target);
		}
	}, { rootMargin: '200px' })
	: null;

export function minimap(map, className) {
	const box = el('div', className);
	const img = el('img');
	img.alt = '';
	box.append(img);
	const load = () => mapImage(map).then(url => { if (url) img.src = url; else box.classList.add('none'); });
	if (!mapObserver) load();
	else { lazyMaps.set(box, load); mapObserver.observe(box); }
	return box;
}

export function itemIconImg(id, className = 'cw-item-icon') {
	const img = el('img', className);
	img.alt = '';
	itemIcon(id).then(url => { if (url) img.src = url; });
	return img;
}

/** Janela de descrição do próprio jogo (o clique direito do inventário). */
export function showItemInfo(id, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	const info = DB.getItemInfo(id);
	if (!info) return;
	if (ItemInfo.uid === id && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = id;
	ItemInfo.setItem({ ITID: id, IsIdentified: 1, count: 1, type: info.type ?? 3 });
}

/** Descrição do item sem os códigos de cor (^RRGGBB). */
export function itemDescription(id) {
	const lines = DB.getItemInfo(id)?.identifiedDescriptionName;
	const text = Array.isArray(lines) ? lines.join('\n') : String(lines || '');
	return text.replace(/\^[0-9a-fA-F]{6}/g, '').trim();
}

// ---------------------------------------------------------------------------
// Tabelas
// ---------------------------------------------------------------------------
/** Famílias de classe para o requisito "f<id>" (a família inteira da classe base). */
export const FAMILIES = [
	{ id: 0, name: 'Aprendiz' }, { id: 1, name: 'Espadachim' }, { id: 2, name: 'Mago' },
	{ id: 3, name: 'Arqueiro' }, { id: 4, name: 'Noviço' }, { id: 5, name: 'Mercador' },
	{ id: 6, name: 'Gatuno' }, { id: 4046, name: 'Taekwon' }, { id: 24, name: 'Justiceiro' },
	{ id: 25, name: 'Ninja' }, { id: 4218, name: 'Doram' }
];

/**
 * Classes exatas de cada família (IDs de DB/Jobs/JobConst.js; sem montarias,
 * que são só visuais). 2ª classe e transclasse são classes DIFERENTES (Caçador
 * ≠ Atirador de Elite). Nas 3ª, a versão vinda de transclasse conta como a
 * mesma (o servidor normaliza). 4ª com o nome original.
 */
export const CLASSES = {
	0: [[23, 'Super Aprendiz'], [4190, 'Super Aprendiz Expandido'], [4307, 'Hyper Novice']],
	1: [[7, 'Cavaleiro'], [14, 'Templário'], [4008, 'Lorde'], [4015, 'Paladino'], [4054, 'Cavaleiro Rúnico'], [4066, 'Guardião Real'], [4252, 'Dragon Knight'], [4258, 'Imperial Guard']],
	2: [[9, 'Bruxo'], [16, 'Sábio'], [4010, 'Arquimago'], [4017, 'Professor'], [4055, 'Arcano'], [4067, 'Feiticeiro'], [4255, 'Arch Mage'], [4261, 'Elemental Master']],
	3: [[11, 'Caçador'], [19, 'Bardo'], [20, 'Odalisca'], [4012, 'Atirador de Elite'], [4020, 'Menestrel'], [4021, 'Cigana'], [4056, 'Sentinela'], [4068, 'Trovador'], [4069, 'Musa'], [4257, 'Windhawk'], [4263, 'Troubadour'], [4264, 'Trouvere']],
	4: [[8, 'Sacerdote'], [15, 'Monge'], [4009, 'Sumo Sacerdote'], [4016, 'Mestre'], [4057, 'Arcebispo'], [4070, 'Shura'], [4256, 'Cardinal'], [4262, 'Inquisitor']],
	5: [[10, 'Ferreiro'], [18, 'Alquimista'], [4011, 'Mestre-Ferreiro'], [4019, 'Criador'], [4058, 'Mecânico'], [4071, 'Bioquímico'], [4253, 'Meister'], [4259, 'Biolo']],
	6: [[12, 'Mercenário'], [17, 'Arruaceiro'], [4013, 'Algoz'], [4018, 'Desordeiro'], [4059, 'Sicário'], [4072, 'Renegado'], [4254, 'Shadow Cross'], [4260, 'Abyss Chaser']],
	4046: [[4047, 'Mestre Taekwon'], [4049, 'Espiritualista'], [4239, 'Star Emperor'], [4240, 'Soul Reaper'], [4302, 'Sky Emperor'], [4303, 'Soul Ascetic']],
	24: [[4215, 'Insurgente'], [4306, 'Night Watch']],
	25: [[4211, 'Kagerou'], [4212, 'Oboro'], [4304, 'Shinkiro'], [4305, 'Shiranui']],
	4218: [[4308, 'Spirit Handler']]
};
/** Chave das listas de itens da semanal: -1 todas, id da família, ou 100000 + id da classe exata. */
export const CLASS_KEY = 100000;
export function classListName(key) {
	if (key < 0) return 'Todas as classes';
	if (key >= CLASS_KEY) {
		const id = key - CLASS_KEY;
		for (const list of Object.values(CLASSES)) { const c = list.find(x => x[0] === id); if (c) return c[1]; }
		return `Classe ${id}`;
	}
	return FAMILIES.find(f => f.id === key)?.name || `Família ${key}`;
}
export const RACES = ['Amorfo', 'Morto-vivo', 'Bruto', 'Planta', 'Inseto', 'Peixe', 'Demônio', 'Humanoide', 'Anjo', 'Dragão'];
export const ELEMENTS = ['Neutro', 'Água', 'Terra', 'Fogo', 'Vento', 'Veneno', 'Sagrado', 'Sombrio', 'Fantasma', 'Maldito'];
export const SIZES = ['Pequeno', 'Médio', 'Grande'];

// Fraquezas por elemento de defesa (tabela renewal do servidor, db/re/attr_fix.yml):
// [nível 1..4][elemento] = "atacante:dano%;..." só com dano > 100%, do maior pro menor.
const WEAK = [
	['', '5:150;4:150', '5:150;3:150', '5:150;1:150', '5:150;2:150', '4:150;3:150;2:150;1:150', '9:125;7:125', '6:125', '8:125', '6:125;3:125'],
	['', '4:175;5:150', '3:175;5:150', '1:175;5:150', '2:175;5:150', '4:150;3:150;2:150;1:150', '9:150;7:150', '6:150', '8:150;9:125', '6:150;3:150;8:125'],
	['', '4:200;5:125', '3:200;5:125', '1:200;5:125', '2:200;5:125', '4:125;3:125;2:125;1:125', '9:175;7:175', '6:175', '8:175;9:150', '6:175;3:175;8:150'],
	['', '4:200;5:125', '3:200;5:125', '1:200;5:125', '2:200;5:125', '4:125;3:125;2:125;1:125', '9:200;7:200', '6:200', '8:200;9:175', '6:200;3:200;8:175'],
];
/** Elemento do monstro (valor de MOB_ELEMENT: elemento + nível×20) -> "Terra 1". */
export function elementName(ele) {
	const e = ele % 20, lv = Math.max(1, Math.min(4, Math.floor(ele / 20) || 1));
	return `${ELEMENTS[e] || e} ${lv}`;
}
/** Elementos que causam mais dano nele: [{ name, pct }], do maior pro menor. */
export function elementWeak(ele) {
	const e = ele % 20, lv = Math.max(1, Math.min(4, Math.floor(ele / 20) || 1));
	return (WEAK[lv - 1]?.[e] || '').split(';').filter(Boolean).map(t => {
		const [a, pct] = t.split(':').map(Number);
		return { name: ELEMENTS[a], pct };
	});
}

// Aviso no topo central da tela (MVP nasceu, rank do Bestiário...). Vai para a central de notificações (épico 30, #423):
// fila, duração do Esc → Notificações e nada por cima da celebração de carta nem do loot.
/** icon: texto ou elemento; cls: '' (rosa), 'fav' (dourado), 'rank' (verde); click: ao clicar no aviso. */
export function screenToast({ icon, title, text, cls = '', click }) {
	NotifyCenter.aviso({ icon, title, text, cls, click });
}
